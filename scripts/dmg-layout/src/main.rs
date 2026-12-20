//! Build-time Finder metadata only. Never link this helper into the desktop app.
use dmg_layout::{
    AliasHeader, AliasKind, AliasRecord, AliasTarget, AliasVolume, CatalogNodeId, DiskType,
    ExtraEntry, FilesystemSignature, HfsTimestamp, HfsTimestampSeconds, VolumeAttributes,
};
use ds_parser::{
    BrowserWindowSettings, FieldKey, FourCC, IconLocation, IconViewProperties, PropertyList,
    Record, WindowBounds,
};
use std::{env, error::Error, fs, os::unix::fs::MetadataExt, path::Path, time::UNIX_EPOCH};

type Result<T> = std::result::Result<T, Box<dyn Error>>;
const BACKGROUND: &str = ".background.tiff";

fn timestamp(file: &fs::Metadata) -> Result<HfsTimestampSeconds> {
    // Alias v2 measures seconds from 1904-01-01.
    let seconds = file.created()?.duration_since(UNIX_EPOCH)?.as_secs() + 2_082_844_800;
    Ok(HfsTimestampSeconds(seconds.try_into()?))
}

fn background_alias(root: &Path, name: &str) -> Result<Vec<u8>> {
    // Get IDs from the mounted volume. Never embed the builder's temporary path.
    let folder = root.metadata()?;
    let image = root.join(BACKGROUND).metadata()?;
    let created = timestamp(&folder)?;
    let image_created = timestamp(&image)?;
    let volume = AliasVolume::new(
        name,
        created,
        FilesystemSignature::HIERARCHICAL_FILE_SYSTEM_PLUS,
        DiskType::Fixed,
    )?;
    let target = AliasTarget::new(
        AliasKind::File,
        CatalogNodeId(folder.ino().try_into()?),
        BACKGROUND,
        CatalogNodeId(image.ino().try_into()?),
        image_created,
    )?;
    // Use the same classic alias flags as the previous installer, independent of the host disk.
    let mut header = AliasHeader::new(volume, target);
    header.volume_attributes = VolumeAttributes(0);
    let alias = AliasRecord::new(
        header,
        vec![
            ExtraEntry::carbon_folder_name(name)?,
            ExtraEntry::high_resolution_volume_creation_date(HfsTimestamp(
                u64::from(created.0) << 16,
            ))?,
            ExtraEntry::high_resolution_creation_date(HfsTimestamp(
                u64::from(image_created.0) << 16,
            ))?,
            ExtraEntry::carbon_path(format!("{name}:{BACKGROUND}"))?,
            ExtraEntry::unicode_target_name(BACKGROUND)?,
            ExtraEntry::unicode_volume_name(name)?,
            ExtraEntry::portable_operating_system_interface_path(format!("/{BACKGROUND}"))?,
            ExtraEntry::portable_operating_system_interface_volume_path(format!(
                "/Volumes/{name}"
            ))?,
        ],
    )?;
    Ok(alias.to_bytes()?)
}

fn layout(name: &str, alias: Vec<u8>) -> Vec<Record> {
    let window = BrowserWindowSettings::builder()
        .window_bounds(WindowBounds {
            x: 200.,
            y: 160.,
            width: 660.,
            height: 410.,
        })
        .show_sidebar(false)
        .container_show_sidebar(false)
        .sidebar_width(180.)
        .show_toolbar(false)
        .show_status_bar(false)
        .show_path_bar(false)
        .show_tab_view(false)
        .unknown([("PreviewPaneVisibility".into(), false.into())].into())
        .build();
    let icons = IconViewProperties::builder()
        .arrange_by("none")
        .icon_size(112.)
        .text_size(14.)
        .label_on_bottom(true)
        .background_type(2)
        .background_color((1., 1., 1.))
        .grid_offset((0., 0.))
        .grid_spacing(100.)
        .show_icon_preview(false)
        .show_item_info(false)
        .view_options_version(1)
        .unknown(
            [
                ("backgroundImageAlias".into(), PropertyList::Data(alias)),
                ("scrollPositionX".into(), 0.0.into()),
                ("scrollPositionY".into(), 0.0.into()),
            ]
            .into(),
        )
        .build();
    vec![
        Record::new(".", FieldKey::bwsp, window),
        Record::new(".", FieldKey::icvl, FourCC::from(*b"icnv")),
        Record::new(".", FieldKey::icvp, icons),
        Record::new(".", FieldKey::vSrn, 1_u32),
        Record::new("Applications", FieldKey::Iloc, IconLocation::new(495, 214)),
        Record::new(
            format!("{name}.app"),
            FieldKey::Iloc,
            IconLocation::new(165, 214),
        ),
    ]
}

fn verify(bytes: &[u8], expected: &[Record]) -> Result<()> {
    let store = ds_parser::parse(bytes)?;
    if store.records.len() != expected.len() {
        return Err("Unexpected number of Finder layout records".into());
    }
    for record in expected {
        if !store.records.contains(record) {
            return Err(
                format!("Invalid Finder layout: {} {:?}", record.name, record.field).into(),
            );
        }
    }
    Ok(())
}

fn main() -> Result<()> {
    let args: Vec<_> = env::args().collect();
    let [_, action, mount, name] = args.as_slice() else {
        return Err("expected write|verify MOUNT VOLUME_NAME".into());
    };
    let root = Path::new(mount);
    let expected = layout(name, background_alias(root, name)?);
    let path = root.join(".DS_Store");
    match action.as_str() {
        "write" => fs::write(&path, ds_parser::write(&expected)?)?,
        "verify" => (),
        _ => return Err("unknown layout action".into()),
    }
    verify(&fs::read(path)?, &expected)
}

#[test]
fn finder_layout_preserves_positions_and_rejects_stale_backgrounds() -> Result<()> {
    let expected = layout("SkillShelf Preview", vec![1, 2]);
    let bytes = ds_parser::write(&expected)?;
    verify(&bytes, &expected)?;
    let records = ds_parser::parse(&bytes)?.records;
    for (file, x) in [("SkillShelf Preview.app", 165), ("Applications", 495)] {
        assert!(records.contains(&Record::new(
            file,
            FieldKey::Iloc,
            IconLocation::new(x, 214)
        )));
    }
    assert!(verify(&bytes, &layout("SkillShelf Preview", vec![1, 3])).is_err());
    assert!(verify(&bytes, &layout("Renamed", vec![1, 2])).is_err());
    assert!(verify(&bytes[..32], &expected).is_err());
    Ok(())
}
