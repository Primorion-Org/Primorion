//! The three sounds. They are played here, and not by the page: Windows slows down or stops the page of a hidden window, and this
//! goes on with only the icon in the tray. The files are made by `node scripts/sons.ts`.
#[cfg(windows)]
use std::sync::atomic::{AtomicBool, Ordering};

const HEADER: usize = 44;

fn file(name: &str) -> Option<&'static [u8]> {
    match name {
        "terminou" => Some(include_bytes!("../sons/terminou.wav")),
        "precisa" => Some(include_bytes!("../sons/precisa.wav")),
        "falhou" => Some(include_bytes!("../sons/falhou.wav")),
        _ => None,
    }
}
/// The same strengths of VOLUMES, in src/catalog/sounds.ts.
fn strength(volume: &str) -> f32 {
    match volume {
        "baixo" => 0.3,
        "alto" => 1.0,
        _ => 0.6,
    }
}
/// The volume is in the sound itself, so the one that Windows keeps for the Primorion stays as the person left it.
fn at_volume(file: &[u8], strength: f32) -> Vec<u8> {
    let mut out = file.to_vec();
    for two in out[HEADER..].chunks_exact_mut(2) {
        let value = (f32::from(i16::from_le_bytes([two[0], two[1]])) * strength) as i16;
        two.copy_from_slice(&value.to_le_bytes());
    }
    out
}
/// `asked`: the person clicked on “Ouvir”, so it plays even in a silence of Windows. Without a device of sound, nothing happens.
pub fn play(name: &str, volume: &str, asked: bool) {
    let Some(file) = file(name) else { return };
    let sound = at_volume(file, strength(volume));
    #[cfg(windows)]
    std::thread::spawn(move || {
        use windows_sys::Win32::Media::Audio::{PlaySoundW, SND_MEMORY, SND_NODEFAULT, SND_SYNC};
        static PLAYING: AtomicBool = AtomicBool::new(false);
        if (!asked && silence()) || PLAYING.swap(true, Ordering::SeqCst) {
            return;
        }
        // The sound stays in memory until it ends, because this waits for it.
        unsafe { PlaySoundW(sound.as_ptr().cast(), std::ptr::null_mut(), SND_MEMORY | SND_SYNC | SND_NODEFAULT) };
        PLAYING.store(false, Ordering::SeqCst);
    });
    #[cfg(not(windows))]
    let _ = (sound, asked);
}
/// Whether the person asked Windows for silence (“Assistente de foco” or “Não perturbe”). There is no official way to ask, so any
/// answer that is not exactly the expected one counts as no silence.
#[cfg(windows)]
fn silence() -> bool {
    use windows_sys::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress};
    type Query = unsafe extern "system" fn(*const u64, *const u8, *const u8, *mut u32, *mut u32, *mut u32) -> i32;
    // The state of the focus assist: 0 is off, 1 lets only the priority ones and 2 only the alarms.
    const FOCUS: u64 = 0x0D83_063E_A3BF_1C75;
    let library: Vec<u16> = "ntdll.dll\0".encode_utf16().collect();
    unsafe {
        let module = GetModuleHandleW(library.as_ptr());
        if module.is_null() {
            return false;
        }
        let Some(found) = GetProcAddress(module, c"NtQueryWnfStateData".as_ptr().cast()) else { return false };
        let query: Query = std::mem::transmute(found);
        let (mut stamp, mut value, mut size) = (0u32, 0u32, 4u32);
        query(&FOCUS, std::ptr::null(), std::ptr::null(), &mut stamp, &mut value, &mut size) == 0 && size == 4 && (value == 1 || value == 2)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn the_volume_changes_only_the_sound() {
        for name in ["terminou", "precisa", "falhou"] {
            let whole = file(name).unwrap();
            assert_eq!((&whole[..4], &whole[8..12], &whole[36..40]), (&b"RIFF"[..], &b"WAVE"[..], &b"data"[..]));
            let (low, high) = (at_volume(whole, strength("baixo")), at_volume(whole, strength("alto")));
            assert_eq!((low.len(), &low[..HEADER], &high[..]), (whole.len(), &whole[..HEADER], whole));
            let top = |f: &[u8]| f[HEADER..].chunks_exact(2).map(|b| i16::from_le_bytes([b[0], b[1]]).unsigned_abs()).max().unwrap();
            assert!(top(&low) > 1000 && top(&low) * 3 < top(&high));
        }
        assert!(file("../outro").is_none());
    }
}
