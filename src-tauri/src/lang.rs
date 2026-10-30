pub fn is_en(lang: &str) -> bool {
    lang == "en"
}

pub fn tr(lang: &str, ko: &str, en: &str) -> String {
    if is_en(lang) {
        en.to_string()
    } else {
        ko.to_string()
    }
}
