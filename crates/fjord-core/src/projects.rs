use rusqlite::{OptionalExtension, Row, params};

use crate::error::{Error, Result};
use crate::models::{NewProject, Project, ProjectPatch, ProjectSummary, Status};
use crate::store::{Store, require_text};

/// (color, is_done) of every new project's columns; names come from `status_names`.
const DEFAULT_STATUSES: &[(&str, bool)] =
    &[("#8b8f98", false), ("#f5a524", false), ("#3fb950", true)];
/// (name, color, is_done) of Azure Boards' default columns. Kept in English in every
/// locale so they match the work item states.
const AZURE_STATUSES: &[(&str, &str, bool)] = &[
    ("New", "#8b8f98", false),
    ("Active", "#f5a524", false),
    ("Resolved", "#7aa6b8", false),
    ("Closed", "#3fb950", true),
];
const DEFAULT_ICON: &str = ">_";

/// (name, color, is_done) of a new project's columns: Azure's when asked for, else Fjord's.
fn new_project_statuses(new: &NewProject) -> Vec<(&'static str, &'static str, bool)> {
    if new.columns.as_deref() == Some("azure") {
        return AZURE_STATUSES.to_vec();
    }
    status_names(new.locale.as_deref())
        .into_iter()
        .zip(DEFAULT_STATUSES)
        .map(|(name, (color, is_done))| (name, *color, *is_done))
        .collect()
}

/// Column names for a locale; English unless Norwegian is asked for.
pub fn status_names(locale: Option<&str>) -> [&'static str; 3] {
    let lang = locale.unwrap_or("").to_lowercase();
    if ["no", "nb", "nn"].iter().any(|l| lang.starts_with(l)) {
        ["Å gjøre", "Pågår", "Ferdig"]
    } else {
        ["To do", "In progress", "Done"]
    }
}

const PROJECT_COLS: &str =
    "id, name, slug, description, color, icon, created_at, updated_at, archived_at";

fn project_from_row(row: &Row) -> rusqlite::Result<Project> {
    Ok(Project {
        id: row.get(0)?,
        name: row.get(1)?,
        slug: row.get(2)?,
        description: row.get(3)?,
        color: row.get(4)?,
        icon: row.get(5)?,
        created_at: row.get(6)?,
        updated_at: row.get(7)?,
        archived_at: row.get(8)?,
    })
}

fn status_from_row(row: &Row) -> rusqlite::Result<Status> {
    Ok(Status {
        id: row.get(0)?,
        project_id: row.get(1)?,
        name: row.get(2)?,
        color: row.get(3)?,
        position: row.get(4)?,
        is_done: row.get(5)?,
    })
}

/// "Min Første App!" -> "min-forste-app"
pub fn slugify(name: &str) -> String {
    let mapped: String = name
        .to_lowercase()
        .chars()
        .map(|c| match c {
            'æ' => 'e',
            'ø' => 'o',
            'å' => 'a',
            c if c.is_ascii_alphanumeric() => c,
            _ => '-',
        })
        .collect();
    let slug = mapped
        .split('-')
        .filter(|p| !p.is_empty())
        .collect::<Vec<_>>()
        .join("-");
    if slug.is_empty() {
        "project".to_string()
    } else {
        slug
    }
}

impl Store {
    pub fn create_project(&mut self, new: NewProject) -> Result<Project> {
        let name = require_text(&new.name, "project name")?;
        let slug = self.unique_slug(&slugify(&name))?;
        let tx = self.conn.transaction()?;
        tx.execute(
            "INSERT INTO projects (name, slug, description, color, icon)
             VALUES (?1, ?2, ?3, coalesce(?4, '#7aa6b8'), coalesce(?5, ?6))",
            params![
                name,
                slug,
                new.description.trim(),
                new.color,
                new.icon,
                DEFAULT_ICON
            ],
        )?;
        let id = tx.last_insert_rowid();
        for (position, (status, color, is_done)) in
            new_project_statuses(&new).into_iter().enumerate()
        {
            tx.execute(
                "INSERT INTO statuses (project_id, name, color, position, is_done)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![id, status, color, position as i64, is_done],
            )?;
        }
        tx.commit()?;
        self.log(Some(id), None, "project.create", &name, None)?;
        self.get_project(id)
    }

    fn unique_slug(&self, base: &str) -> Result<String> {
        let mut candidate = base.to_string();
        let mut n = 2;
        while self
            .conn
            .query_row(
                "SELECT 1 FROM projects WHERE slug = ?1",
                [&candidate],
                |_| Ok(()),
            )
            .optional()?
            .is_some()
        {
            candidate = format!("{base}-{n}");
            n += 1;
        }
        Ok(candidate)
    }

    pub fn get_project(&self, id: i64) -> Result<Project> {
        self.conn
            .query_row(
                &format!("SELECT {PROJECT_COLS} FROM projects WHERE id = ?1"),
                [id],
                project_from_row,
            )
            .optional()?
            .ok_or_else(|| Error::NotFound(format!("project {id}")))
    }

    /// Looks a project up by numeric id or slug (handy for CLI and agents).
    pub fn find_project(&self, id_or_slug: &str) -> Result<Project> {
        if let Ok(id) = id_or_slug.parse::<i64>() {
            // A purely numeric slug (e.g. "2026") must stay reachable when no project has that id.
            match self.get_project(id) {
                Err(Error::NotFound(_)) => {}
                found => return found,
            }
        }
        self.conn
            .query_row(
                &format!("SELECT {PROJECT_COLS} FROM projects WHERE slug = ?1 COLLATE NOCASE"),
                [id_or_slug],
                project_from_row,
            )
            .optional()?
            .ok_or_else(|| Error::NotFound(format!("project «{id_or_slug}»")))
    }

    pub fn list_projects(&self, include_archived: bool) -> Result<Vec<ProjectSummary>> {
        let cols = PROJECT_COLS
            .split(", ")
            .map(|c| format!("p.{c}"))
            .collect::<Vec<_>>()
            .join(", ");
        let mut stmt = self.conn.prepare(&format!(
            "SELECT {cols},
                (SELECT count(*) FROM tasks t WHERE t.project_id = p.id AND t.archived_at IS NULL),
                (SELECT count(*) FROM tasks t JOIN statuses s ON s.id = t.status_id
                  WHERE t.project_id = p.id AND t.archived_at IS NULL AND s.is_done),
                (SELECT count(*) FROM tasks t JOIN statuses s ON s.id = t.status_id
                  WHERE t.project_id = p.id AND t.archived_at IS NULL AND NOT s.is_done
                    AND t.due_at IS NOT NULL AND t.due_at < date('now'))
             FROM projects p
             WHERE ?1 OR p.archived_at IS NULL
             ORDER BY p.archived_at IS NOT NULL, p.updated_at DESC, p.id DESC"
        ))?;
        let rows = stmt.query_map([include_archived], |row| {
            Ok(ProjectSummary {
                project: project_from_row(row)?,
                task_count: row.get(9)?,
                done_count: row.get(10)?,
                overdue_count: row.get(11)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    pub fn update_project(&mut self, id: i64, patch: ProjectPatch) -> Result<Project> {
        let current = self.get_project(id)?;
        let name = match &patch.name {
            Some(n) => require_text(n, "project name")?,
            None => current.name.clone(),
        };
        self.conn.execute(
            "UPDATE projects SET name = ?1, description = ?2, color = ?3, icon = ?4,
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
             WHERE id = ?5",
            params![
                name,
                patch.description.unwrap_or(current.description),
                patch.color.unwrap_or(current.color),
                patch.icon.unwrap_or(current.icon),
                id
            ],
        )?;
        self.log(Some(id), None, "project.update", &name, None)?;
        self.get_project(id)
    }

    /// Archiving is reversible; Fjord never hard-deletes from the UI or agents.
    pub fn set_project_archived(&mut self, id: i64, archived: bool) -> Result<Project> {
        let project = self.get_project(id)?;
        self.conn.execute(
            "UPDATE projects SET archived_at = CASE WHEN ?1 THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') END,
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
             WHERE id = ?2",
            params![archived, id],
        )?;
        let action = if archived {
            "project.archive"
        } else {
            "project.restore"
        };
        self.log(Some(id), None, action, &project.name, None)?;
        self.get_project(id)
    }

    pub fn list_statuses(&self, project_id: i64) -> Result<Vec<Status>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, project_id, name, color, position, is_done
             FROM statuses WHERE project_id = ?1 ORDER BY position",
        )?;
        let rows = stmt.query_map([project_id], status_from_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Finds a status in a project by id or (case-insensitive) name.
    pub fn find_status(&self, project_id: i64, id_or_name: &str) -> Result<Status> {
        let wanted = id_or_name.trim().to_lowercase();
        self.list_statuses(project_id)?
            .into_iter()
            .find(|s| s.id.to_string() == wanted || s.name.to_lowercase() == wanted)
            .ok_or_else(|| Error::NotFound(format!("status «{id_or_name}»")))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_util::store;

    #[test]
    fn slugify_handles_norwegian_letters_and_symbols() {
        assert_eq!(slugify("Min Første App!"), "min-forste-app");
        assert_eq!(slugify("Bokost   2.0"), "bokost-2-0");
        assert_eq!(slugify("!!!"), "project");
    }

    #[test]
    fn azure_columns_give_the_four_azure_states_in_english() {
        let (mut s, _dir) = store();
        let p = s
            .create_project(NewProject {
                name: "Sprint".into(),
                locale: Some("nb".into()),
                columns: Some("azure".into()),
                ..Default::default()
            })
            .unwrap();
        let statuses = s.list_statuses(p.id).unwrap();
        assert_eq!(
            statuses.iter().map(|s| s.name.as_str()).collect::<Vec<_>>(),
            ["New", "Active", "Resolved", "Closed"]
        );
        assert_eq!(
            statuses.iter().map(|s| s.is_done).collect::<Vec<_>>(),
            [false, false, false, true]
        );
    }

    #[test]
    fn create_project_adds_default_statuses_and_logs_activity() {
        let (mut s, _dir) = store();
        let p = s
            .create_project(NewProject {
                name: " Reisly ".into(),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(p.name, "Reisly");
        assert_eq!(p.slug, "reisly");
        let statuses = s.list_statuses(p.id).unwrap();
        assert_eq!(
            statuses.iter().map(|s| s.name.as_str()).collect::<Vec<_>>(),
            ["To do", "In progress", "Done"]
        );
        assert_eq!(p.icon, ">_");
        assert!(statuses[2].is_done);
        assert_eq!(
            s.recent_activity(Some(p.id), 10).unwrap()[0].action,
            "project.create"
        );
    }

    #[test]
    fn duplicate_names_get_unique_slugs() {
        let (mut s, _dir) = store();
        let a = s
            .create_project(NewProject {
                name: "App".into(),
                ..Default::default()
            })
            .unwrap();
        let b = s
            .create_project(NewProject {
                name: "App".into(),
                ..Default::default()
            })
            .unwrap();
        assert_eq!((a.slug.as_str(), b.slug.as_str()), ("app", "app-2"));
    }

    #[test]
    fn empty_name_is_rejected() {
        let (mut s, _dir) = store();
        let err = s
            .create_project(NewProject {
                name: "   ".into(),
                ..Default::default()
            })
            .unwrap_err();
        assert!(matches!(err, Error::Invalid(_)));
    }

    #[test]
    fn find_project_by_id_or_slug() {
        let (mut s, _dir) = store();
        let p = s
            .create_project(NewProject {
                name: "Bokost".into(),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(s.find_project("bokost").unwrap().id, p.id);
        assert_eq!(s.find_project(&p.id.to_string()).unwrap().id, p.id);
        assert!(matches!(s.find_project("nope"), Err(Error::NotFound(_))));
    }

    #[test]
    fn find_project_slug_is_case_insensitive() {
        let (mut s, _dir) = store();
        let p = s
            .create_project(NewProject {
                name: "Bokost".into(),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(s.find_project("Bokost").unwrap().id, p.id);
        assert_eq!(s.find_project("BOKOST").unwrap().id, p.id);
    }

    #[test]
    fn find_project_falls_back_to_numeric_slug() {
        let (mut s, _dir) = store();
        let p = s
            .create_project(NewProject {
                name: "2026".into(),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(p.slug, "2026");
        assert_ne!(p.id, 2026);
        assert_eq!(s.find_project("2026").unwrap().id, p.id);
        assert!(matches!(s.find_project("9999"), Err(Error::NotFound(_))));
    }

    #[test]
    fn archived_projects_are_hidden_unless_requested() {
        let (mut s, _dir) = store();
        let p = s
            .create_project(NewProject {
                name: "Old".into(),
                ..Default::default()
            })
            .unwrap();
        s.set_project_archived(p.id, true).unwrap();
        assert!(s.list_projects(false).unwrap().is_empty());
        assert_eq!(s.list_projects(true).unwrap().len(), 1);
        s.set_project_archived(p.id, false).unwrap();
        assert_eq!(s.list_projects(false).unwrap().len(), 1);
    }

    #[test]
    fn update_project_keeps_unpatched_fields() {
        let (mut s, _dir) = store();
        let p = s
            .create_project(NewProject {
                name: "A".into(),
                description: "desc".into(),
                ..Default::default()
            })
            .unwrap();
        let u = s
            .update_project(
                p.id,
                ProjectPatch {
                    color: Some("#ff0000".into()),
                    ..Default::default()
                },
            )
            .unwrap();
        assert_eq!(
            (u.name.as_str(), u.description.as_str(), u.color.as_str()),
            ("A", "desc", "#ff0000")
        );
    }

    #[test]
    fn find_status_by_name_is_case_insensitive() {
        let (mut s, _dir) = store();
        let p = s
            .create_project(NewProject {
                name: "A".into(),
                ..Default::default()
            })
            .unwrap();
        assert!(s.find_status(p.id, "done").unwrap().is_done);
        assert!(s.find_status(p.id, "IN PROGRESS").is_ok());
    }

    #[test]
    fn norwegian_locale_gets_norwegian_columns() {
        let (mut s, _dir) = store();
        let p = s
            .create_project(NewProject {
                name: "A".into(),
                locale: Some("nb_NO".into()),
                ..Default::default()
            })
            .unwrap();
        assert!(s.find_status(p.id, "ferdig").unwrap().is_done);
        assert!(s.find_status(p.id, "PÅGÅR").is_ok());
        assert_eq!(status_names(Some("en_US.UTF-8"))[0], "To do");
    }
}
