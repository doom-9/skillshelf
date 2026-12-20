//! Four independent, serial RPC sessions. Tickets live in their issuing process.
use serde_json::{Value, json};
use std::{
    env,
    path::{Path, PathBuf},
    process::Stdio,
    sync::{
        LazyLock,
        atomic::{AtomicU64, Ordering},
    },
    time::Duration,
};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    process::{Child, ChildStdin, ChildStdout, Command},
    runtime::Runtime,
    sync::Mutex,
};

const MAX: u64 = 32 * 1024 * 1024;
const LOST: &str = "引擎连接已中断，请重新扫描。";
const CHECK: &str = "安装引擎连接中断，请先查看操作记录，再重新读取来源。";
static RUNTIME: LazyLock<Runtime> = LazyLock::new(|| {
    tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .unwrap()
});
static NEXT: AtomicU64 = AtomicU64::new(1);
static SESSIONS: [Mutex<Option<Session>>; 4] = [const { Mutex::const_new(None) }; 4];

#[derive(Copy, Clone, PartialEq, Debug)]
enum Channel {
    Library,
    Market,
    Installer,
    Demo,
}

fn route(method: &str) -> Result<(Channel, &str), String> {
    use Channel::*;
    let channel = match method {
        "library.scan" | "library.compare" => Library,
        "market.search" | "market.browse" => Market,
        "demo.skills.list"
        | "demo.install.preview"
        | "demo.install.apply"
        | "demo.operations.undo" => Demo,
        "history.list" | "market.inspect" | "source.resolve" | "source.discard"
        | "install.preview" | "install.apply" | "update.check" | "update.preview"
        | "undo.preview" | "undo.apply" | "manage.preview" | "manage.apply" | "storage.inspect"
        | "storage.cleanup" => Installer,
        _ => return Err("未知的维护操作。".into()),
    };
    Ok((channel, method.strip_prefix("demo.").unwrap_or(method)))
}

struct Session {
    child: Child,
    input: ChildStdin,
    output: BufReader<ChildStdout>,
}

impl Session {
    fn start(contents: &Path, home: &Path, temp: &Path, channel: Channel) -> std::io::Result<Self> {
        let bundle = contents.join("Resources/engine");
        let core = bundle.join("core");
        let mut cmd = Command::new(contents.join("Helpers/node"));
        cmd.env_clear()
            .env("TMPDIR", temp)
            .env("HOME", temp)
            .env("LANG", "zh_CN.UTF-8")
            .env("PATH", "")
            .current_dir(temp)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true);
        if matches!(channel, Channel::Library | Channel::Installer) {
            cmd.env("HOME", home)
                .args(["--permission", "--allow-fs-read=*"]);
            #[cfg(not(test))]
            for key in ["XDG_CONFIG_HOME", "CLAUDE_CONFIG_DIR", "CODEX_HOME"] {
                if let Some(val) = env::var_os(key) {
                    cmd.env(key, val);
                }
            }
        }
        match channel {
            Channel::Library => cmd.arg(core.join("main.js")).arg("--library"),
            Channel::Market => cmd
                .arg("--permission")
                .arg(format!("--allow-fs-read={}", bundle.display()))
                .arg(core.join("discovery.js")),
            Channel::Installer => cmd
                .arg("--allow-fs-write=*")
                .arg(core.join("install/rpc.js")),
            Channel::Demo => cmd.arg(core.join("main.js")),
        };
        let mut child = cmd.spawn()?;
        Ok(Self {
            input: child.stdin.take().unwrap(),
            output: BufReader::new(child.stdout.take().unwrap()),
            child,
        })
    }

    async fn exchange(&mut self, payload: &[u8], id: u64) -> Result<String, ()> {
        self.input.write_all(payload).await.map_err(|_| ())?;
        self.input.write_all(b"\n").await.map_err(|_| ())?;
        let mut frame = Vec::new();
        (&mut self.output)
            .take(MAX + 1)
            .read_until(b'\n', &mut frame)
            .await
            .map_err(|_| ())?;
        decode(frame, id)
    }
}

fn decode(frame: Vec<u8>, id: u64) -> Result<String, ()> {
    if frame.len() as u64 > MAX || frame.last() != Some(&b'\n') {
        return Err(());
    }
    let value: Value = serde_json::from_slice(&frame).map_err(|_| ())?;
    if value["id"] != id
        || value["jsonrpc"] != "2.0"
        || value.get("result").is_some() == value.get("error").is_some()
    {
        return Err(());
    }
    String::from_utf8(frame).map_err(|_| ())
}

pub fn request(method: &str, params: &str) -> Result<String, String> {
    let contents = env::current_exe()
        .ok()
        .and_then(|p| p.parent()?.parent().map(PathBuf::from))
        .ok_or(LOST)?;
    let home = env::var_os("HOME")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .ok_or(LOST)?;
    dispatch(&contents, &home, &env::temp_dir(), method, params)
}

fn dispatch(
    contents: &Path,
    home: &Path,
    temp: &Path,
    method: &str,
    params: &str,
) -> Result<String, String> {
    let (channel, name) = route(method)?;
    let params: Value = serde_json::from_str(params).map_err(|_| "无效请求。")?;
    let id = NEXT.fetch_add(1, Ordering::Relaxed);
    let data = json!({"id": id, "method": name, "params": params, "jsonrpc":"2.0"}).to_string();
    let installer = channel == Channel::Installer;
    let failure = if installer { CHECK } else { LOST };
    RUNTIME.block_on(async {
        let mut slot = SESSIONS[channel as usize].lock().await;
        if slot
            .as_mut()
            .is_some_and(|s| !matches!(s.child.try_wait(), Ok(None)))
        {
            *slot = None;
        }
        if slot.is_none() {
            *slot = Some(Session::start(contents, home, temp, channel).map_err(|_| failure)?);
        }
        let session = slot.as_mut().unwrap();
        let timeout = Duration::from_secs(if installer { 80 } else { 20 });
        match tokio::time::timeout(timeout, session.exchange(data.as_bytes(), id)).await {
            Ok(Ok(frame)) => Ok(frame),
            _ => {
                *slot = None;
                Err(failure.to_owned())
            }
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn frame_limits() {
        let frame = format!(
            "{{\"jsonrpc\":\"2.0\",\"id\":12,\"result\":\"{}\"}}\n",
            "文".repeat(3_000_000)
        );
        assert!(decode(frame.into_bytes(), 12).is_ok());
        assert!(decode(vec![b'\n'; MAX as usize + 1], 1).is_err());
        assert!(decode(b"{\"jsonrpc\":\"2.0\",\"id\":2,\"result\":1}\n".to_vec(), 1).is_err());
        assert!(decode(b"{}".to_vec(), 1).is_err());
    }
    #[test]
    fn allowlist() {
        assert!(route("demo.source.resolve").is_err());
        assert!(route("exec").is_err());
        assert_eq!(
            route("demo.install.apply").unwrap(),
            (Channel::Demo, "install.apply")
        );
        assert_eq!(route("library.compare").unwrap().0, Channel::Library);
    }

    #[test]
    #[ignore = "requires a signed desktop build"]
    fn bundled_engine() {
        use std::fs;
        let root = tempfile::tempdir().unwrap();
        let temp = root.path().canonicalize().unwrap();
        let home = temp.join("测试 用户");
        let project = home.join("空 项目");
        let src = home.join("导入/skill-sample");
        let contents = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../../build/desktop/SkillShelf Preview.app/Contents")
            .canonicalize()
            .unwrap();
        fs::create_dir_all(&src).unwrap();
        fs::create_dir_all(&project).unwrap();
        assert_eq!(
            super::super::directory(project.clone()).unwrap(),
            project.to_str().unwrap()
        );
        fs::create_dir(project.join(".git")).unwrap();
        for n in 0..125 {
            fs::write(project.join(n.to_string()), b"test").unwrap();
        }
        assert_eq!(
            super::super::directory(project.clone()).unwrap(),
            project.to_str().unwrap()
        );
        let content = "---\nname: skill-sample\ndescription: 中文测试\n---\n# Test\n";
        fs::write(src.join("SKILL.md"), content).unwrap();
        let call = |method: &str, data: Value| -> Value {
            let raw = dispatch(&contents, &home, &temp, method, &data.to_string()).unwrap();
            serde_json::from_str(&raw).unwrap()
        };
        let ok = |method: &str, data: Value| -> Value {
            let r = call(method, data);
            assert!(r["error"].is_null(), "{method}: {}", r["error"]);
            r["result"].clone()
        };
        let scan = || ok("library.scan", json!({"projects":[project]}));
        assert_eq!(scan()["items"], json!([]));
        let resolve = || ok("source.resolve", json!({"kind":"local","location":src}));
        let preview = || {
            ok(
                "install.preview",
                json!({"scope":"project","project":project,"name":"skill-sample","pair":true,"claude":true}),
            )
        };
        resolve();
        let review = preview();
        ok("source.discard", json!({}));
        let apply = |r: &Value| call("install.apply", json!({"ticket":r["ticket"]}));
        assert!(apply(&review)["error"].is_object());
        resolve();
        let review = preview();
        fs::write(src.join("SKILL.md"), format!("{content}changed")).unwrap();
        assert!(apply(&review)["error"].is_object());
        assert!(!project.join(".agents").exists());
        fs::write(src.join("SKILL.md"), content).unwrap();
        resolve();
        let review = preview();
        let receipt = apply(&review);
        assert_eq!(receipt["result"]["status"], "installed", "{receipt}");
        assert!(apply(&review)["error"].is_object());
        assert_eq!(scan()["items"][0]["status"], "shared");
        let file = project.join(".agents/skills/skill-sample/SKILL.md");
        assert_eq!(fs::read_to_string(&file).unwrap(), content);
        let id = receipt["result"]["id"].clone();
        let unlink = ok("manage.preview", json!({"operation":id,"action":"unlink"}));
        let change = ok("manage.apply", json!({"ticket":unlink["ticket"]}));
        assert!(!project.join(".claude/skills/skill-sample").exists());
        for op in [&change["id"], &id] {
            let undo = ok("undo.preview", json!({"operation":op}));
            ok("undo.apply", json!({"ticket":undo["ticket"]}));
        }
        assert!(!file.exists());
        assert!(!project.join("skills-lock.json").exists());
        assert_eq!(fs::read_to_string(src.join("SKILL.md")).unwrap(), content);
        let demo = ok("demo.install.preview", json!({}));
        assert_eq!(
            ok("demo.install.apply", json!({"preview":demo["preview"]}))["phase"],
            "installed"
        );
        assert_eq!(ok("demo.operations.undo", json!({}))["phase"], "ready");
        if env::var_os("SKILLSHELF_ONLINE").is_some() {
            let hits = ok("market.search", json!({"query":"find-skills"}));
            let hit = hits["skills"]
                .as_array()
                .unwrap()
                .iter()
                .find(|v| v["name"] == "find-skills" && v["repository"] == "vercel-labs/skills")
                .unwrap();
            let detail = ok("market.inspect", hit.clone());
            assert_eq!(detail["name"], hit["name"]);
            let plan = ok(
                "install.preview",
                json!({"scope":"project","project":project,"name":hit["name"],"repository":hit["repository"],"discoveryDigest":detail["digest"],"pair":true,"claude":true}),
            );
            assert_eq!(plan["digest"], detail["digest"]);
            ok("source.discard", json!({}));
        }
    }
}
