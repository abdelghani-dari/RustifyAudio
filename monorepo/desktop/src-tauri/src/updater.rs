use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::PathBuf;
use std::process::Command;
use std::time::Duration;

const REPO_SLUG: &str = "abdelghani-dari/RustifyAudio";
const WINDOWS_ASSET_NAME: &str = "rustifyAudio-windows-setup.exe";
const CHECKSUM_ASSET_NAME: &str = "SHA256SUMS.txt";
const ALLOWED_GITHUB_PREFIX: &str = "https://github.com/abdelghani-dari/RustifyAudio/releases/";
const ALLOWED_CDN_PREFIX: &str = "https://objects.githubusercontent.com/";
const ALLOWED_RELEASE_ASSETS_CDN: &str = "https://release-assets.githubusercontent.com/";

#[derive(Debug, Clone, Serialize)]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub download_url: Option<String>,
    pub sha256_url: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GithubRelease {
    tag_name: String,
    assets: Vec<GithubAsset>,
}

#[derive(Debug, Deserialize)]
struct GithubAsset {
    name: String,
    browser_download_url: String,
}

fn is_allowed_download_url(url: &str) -> bool {
    url.starts_with(ALLOWED_GITHUB_PREFIX)
        || url.starts_with(ALLOWED_CDN_PREFIX)
        || url.starts_with(ALLOWED_RELEASE_ASSETS_CDN)
}

fn parse_semver(raw: &str) -> (u32, u32, u32) {
    let cleaned = raw.trim().trim_start_matches(['v', 'V']);
    let mut parts = cleaned
        .split(['.', '-', '+'])
        .filter_map(|p| p.parse::<u32>().ok());
    let major = parts.next().unwrap_or(0);
    let minor = parts.next().unwrap_or(0);
    let patch = parts.next().unwrap_or(0);
    (major, minor, patch)
}

fn is_newer(latest: &str, current: &str) -> bool {
    parse_semver(latest) > parse_semver(current)
}

fn http_agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(10))
        .timeout_read(Duration::from_secs(60))
        .user_agent(concat!("rustifyAudio/", env!("CARGO_PKG_VERSION")))
        .build()
}

pub fn check_latest_release() -> Result<UpdateInfo, String> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let api_url = format!("https://api.github.com/repos/{REPO_SLUG}/releases/latest");

    let resp = http_agent()
        .get(&api_url)
        .set("Accept", "application/vnd.github+json")
        .call()
        .map_err(|e| format!("Update check unavailable: {e}"))?;

    let release: GithubRelease = resp
        .into_json()
        .map_err(|e| format!("Invalid release metadata: {e}"))?;

    let latest = release.tag_name.trim().trim_start_matches(['v', 'V']).to_string();
    let download_url = release
        .assets
        .iter()
        .find(|a| a.name == WINDOWS_ASSET_NAME)
        .map(|a| a.browser_download_url.clone())
        .filter(|u| is_allowed_download_url(u));

    let sha256_url = release
        .assets
        .iter()
        .find(|a| a.name == CHECKSUM_ASSET_NAME)
        .map(|a| a.browser_download_url.clone())
        .filter(|u| is_allowed_download_url(u));

    let has_update = download_url.is_some() && is_newer(&latest, &current);

    Ok(UpdateInfo {
        current_version: current,
        latest_version: latest,
        has_update,
        download_url,
        sha256_url,
    })
}

fn fetch_expected_sha256(agent: &ureq::Agent, sha256_url: &str) -> Result<Option<String>, String> {
    if !is_allowed_download_url(sha256_url) {
        return Err("Blocked untrusted checksum URL.".into());
    }
    let body = agent
        .get(sha256_url)
        .call()
        .map_err(|e| format!("Failed to fetch release checksums: {e}"))?
        .into_string()
        .map_err(|e| format!("Failed to read release checksums: {e}"))?;

    for line in body.lines() {
        let mut parts = line.split_whitespace();
        let Some(hash) = parts.next() else { continue };
        let Some(name) = parts.next() else { continue };
        let clean_name = name.trim_start_matches('*');
        if clean_name == WINDOWS_ASSET_NAME && hash.len() == 64 {
            return Ok(Some(hash.to_ascii_lowercase()));
        }
    }
    Ok(None)
}

pub fn download_and_launch_installer(
    download_url: &str,
    sha256_url: Option<&str>,
) -> Result<(), String> {
    if !is_allowed_download_url(download_url) {
        return Err("Blocked untrusted update download URL.".into());
    }

    let agent = http_agent();
    let expected_hash = match sha256_url {
        Some(url) => fetch_expected_sha256(&agent, url)?,
        None => None,
    };

    let update_dir: PathBuf = std::env::temp_dir().join("rustifyAudio-update");
    fs::create_dir_all(&update_dir)
        .map_err(|e| format!("Could not prepare temporary update directory: {e}"))?;
    let installer_path = update_dir.join(WINDOWS_ASSET_NAME);

    let resp = agent
        .get(download_url)
        .call()
        .map_err(|e| format!("Failed to download update installer: {e}"))?;

    let mut reader = resp.into_reader();
    let mut file = File::create(&installer_path)
        .map_err(|e| format!("Could not create installer file: {e}"))?;

    let mut hasher = Sha256::new();
    let mut buf = [0u8; 32 * 1024];
    loop {
        let n = reader
            .read(&mut buf)
            .map_err(|e| format!("Download interrupted: {e}"))?;
        if n == 0 {
            break;
        }
        file.write_all(&buf[..n])
            .map_err(|e| format!("Failed writing installer: {e}"))?;
        hasher.update(&buf[..n]);
    }
    file.flush()
        .map_err(|e| format!("Failed finalizing installer: {e}"))?;
    drop(file);

    if let Some(expected) = expected_hash {
        let actual: String = hasher
            .finalize()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        if actual != expected {
            let _ = fs::remove_file(&installer_path);
            return Err("Update integrity check failed (SHA-256 mismatch).".into());
        }
    }

    Command::new(&installer_path)
        .spawn()
        .map_err(|e| format!("Could not launch installer: {e}"))?;

    Ok(())
}
