use nsh_core::prelude::*;
mod engine;
mod preferences;

/// The restricted desktop services used by the SkillShelf preview.
#[module]
pub struct Shelf;

#[module]
impl Shelf {
    /// Send one allowlisted request to the matching bundled engine.
    pub async fn request(method: String, params: String) -> Result<String, String> {
        if method.ends_with(".apply") && !method.starts_with("demo.") || method == "storage.cleanup"
        {
            use objc2_app_kit::NSRunningApplication;
            use objc2_foundation::NSString;
            let old = NSRunningApplication::runningApplicationsWithBundleIdentifier(
                &NSString::from_str("io.github.doom-9.SkillShelf"),
            );
            if old.count() > 0 {
                return Err("请先退出旧版 SkillShelf，再重新预览。".into());
            }
        }
        blocking(move || engine::request(&method, &params))
            .await
            .map_err(|_| "引擎连接已中断，请重新扫描。")?
    }

    /// Read a compatible preference from this preview or its predecessor.
    pub fn read(key: String) -> Result<String, String> {
        preferences::read(&key)
    }

    /// Store one named preference in the preview domain.
    pub fn save(key: String, json: String) -> Result<(), String> {
        preferences::save(&key, &json)
    }

    /// Select an existing file or directory in Finder without opening it.
    pub fn reveal(path: String) -> Result<(), String> {
        use objc2_app_kit::NSWorkspace;
        use objc2_foundation::{NSArray, NSString, NSURL};
        let file = std::path::Path::new(&path);
        if !file.is_absolute() || !file.exists() {
            return Err("文件或文件夹已移动，请核对路径后重试。".into());
        }
        let url = NSURL::fileURLWithPath(&NSString::from_str(&path));
        NSWorkspace::sharedWorkspace()
            .activateFileViewerSelectingURLs(&NSArray::from_retained_slice(&[url]));
        Ok(())
    }

    /// Resolve a dropped folder without enumerating its contents.
    pub async fn canonical(path: String) -> Result<String, String> {
        blocking(move || directory(path.into()))
            .await
            .map_err(|_| "请使用有效的本地项目目录。")?
    }

    /// Show the system directory picker. Cancellation returns an empty path.
    pub async fn folder(title: String) -> Result<String, String> {
        blocking(move || {
            let Some(path) = rfd::FileDialog::new().set_title(title).pick_folder() else {
                return Ok(String::new());
            };
            directory(path)
        })
        .await
        .map_err(|_| "请使用有效的本地项目目录。")?
    }
}

fn directory(path: std::path::PathBuf) -> Result<String, String> {
    if path.is_absolute() && path.is_dir() {
        if let Ok(p) = path.canonicalize() {
            if let Ok(text) = p.into_os_string().into_string() {
                return Ok(text);
            }
        }
    }
    Err("请使用有效的本地项目目录。".into())
}

#[native_module("skillshelf-native")]
fn native(registry: &mut Registry) {
    registry.module::<Shelf>();
}
