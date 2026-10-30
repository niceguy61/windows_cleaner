use rusqlite::{params, Connection};
use serde::Serialize;
use std::path::PathBuf;

#[derive(Serialize)]
pub struct HistoryEvent {
    pub id: i64,
    pub kind: String,
    pub summary: String,
    pub reclaimed: u64,
    pub created_at: i64,
}

fn db_path() -> PathBuf {
    let dir = dirs::data_local_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("GhostBusters");
    let _ = std::fs::create_dir_all(&dir);
    dir.join("history.db")
}

fn open() -> Result<Connection, String> {
    let c = Connection::open(db_path()).map_err(|e| e.to_string())?;
    c.execute_batch(
        "CREATE TABLE IF NOT EXISTS events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            kind TEXT NOT NULL,
            summary TEXT NOT NULL,
            reclaimed INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL
        );",
    )
    .map_err(|e| e.to_string())?;
    Ok(c)
}

pub fn record(kind: &str, summary: &str, reclaimed: u64) {
    if let Ok(c) = open() {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);
        let _ = c.execute(
            "INSERT INTO events (kind, summary, reclaimed, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![kind, summary, reclaimed as i64, now],
        );
    }
}

pub fn list(limit: usize) -> Vec<HistoryEvent> {
    let mut out = Vec::new();
    let Ok(c) = open() else {
        return out;
    };
    let Ok(mut stmt) = c.prepare(
        "SELECT id, kind, summary, reclaimed, created_at FROM events ORDER BY created_at DESC, id DESC LIMIT ?1",
    ) else {
        return out;
    };
    if let Ok(rows) = stmt.query_map(params![limit as i64], |row| {
        Ok(HistoryEvent {
            id: row.get(0)?,
            kind: row.get(1)?,
            summary: row.get(2)?,
            reclaimed: row.get::<_, i64>(3)? as u64,
            created_at: row.get(4)?,
        })
    }) {
        for r in rows.flatten() {
            out.push(r);
        }
    }
    out
}
