//! Read previous preferences when needed. Only write the running app's domain.
use objc2::{AnyThread, rc::Retained};
use objc2_foundation::{NSArray, NSData, NSString, NSUserDefaults};
use serde_json::Value;

const PROJECTS: &str = "library.workspaces.v1";
const INTRO: &str = "introduction.dismissed";
const INVALID: &str = "设置无法读取，已保留原值。";

fn suite(id: &str) -> Option<Retained<NSUserDefaults>> {
    NSUserDefaults::initWithSuiteName(NSUserDefaults::alloc(), Some(&NSString::from_str(id)))
}

fn allowed(key: &str) -> Result<(), String> {
    if matches!(key, PROJECTS | INTRO | "settings.v1" | "discovery.saved.v1") {
        Ok(())
    } else {
        Err(INVALID.into())
    }
}

pub fn read(key: &str) -> Result<String, String> {
    allowed(key)?;
    let k = NSString::from_str(key);
    let mut domain = NSUserDefaults::standardUserDefaults();
    for id in ["io.github.doom-9.SkillShelf", "local.skillshelf.lab"] {
        if domain.objectForKey(&k).is_some() || (id == "local.skillshelf.lab" && key != PROJECTS) {
            break;
        }
        if let Some(old) = suite(id) {
            domain = old;
        }
    }
    if domain.objectForKey(&k).is_none() {
        return Ok("null".into());
    }
    match key {
        INTRO => Ok(domain.boolForKey(&k).to_string()),
        PROJECTS => {
            let paths = domain.stringArrayForKey(&k).ok_or(INVALID)?.to_vec();
            Ok(
                serde_json::json!(paths.iter().map(|p| p.to_string()).collect::<Vec<_>>())
                    .to_string(),
            )
        }
        _ => String::from_utf8(domain.dataForKey(&k).ok_or(INVALID)?.to_vec())
            .map_err(|_| INVALID.into()),
    }
}

pub fn save(key: &str, json: &str) -> Result<(), String> {
    allowed(key)?;
    let k = NSString::from_str(key);
    let domain = NSUserDefaults::standardUserDefaults();
    let data: Value = serde_json::from_str(json).map_err(|_| INVALID)?;
    match key {
        INTRO => domain.setBool_forKey(data.as_bool().ok_or(INVALID)?, &k),
        PROJECTS => {
            let paths = data
                .as_array()
                .ok_or(INVALID)?
                .iter()
                .map(|v| {
                    let p = v.as_str().filter(|s| s.starts_with('/')).ok_or(INVALID)?;
                    Ok(NSString::from_str(p))
                })
                .collect::<Result<Vec<_>, String>>()?;
            let paths = NSArray::from_retained_slice(&paths);
            // SAFETY: NSArray<NSString> is a property list object, retained by defaults.
            unsafe { domain.setObject_forKey(Some(&paths), &k) };
        }
        _ if data.is_object() => {
            let bytes = NSData::with_bytes(json.as_bytes());
            // SAFETY: NSData is a property list object, retained by defaults.
            unsafe { domain.setObject_forKey(Some(&bytes), &k) };
        }
        _ => return Err(INVALID.into()),
    }
    Ok(())
}
