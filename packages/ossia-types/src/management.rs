//! Management-window projections for browsing and maintaining the local score library.
use crate::*;

/// Category of an embedded skill.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS,
)]
#[serde(rename_all = "lowercase")]
pub enum SkillCategory {
    Create,
    Transcribe,
    Learn,
    Arrange,
    Convert,
    Compose,
    Teach,
    Export,
}

/// Ordered category and the embedded skills it contains.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS)]
pub struct BuiltinSkillGroup {
    pub category: SkillCategory,
    pub skills: Vec<BuiltinSkillExample>,
}

/// Localized text shown for an embedded skill example.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS)]
pub struct SkillExampleText {
    #[serde(rename = "zh-CN")]
    pub zh_cn: String,
    #[serde(rename = "en-US")]
    pub en_us: String,
}

/// Rendered pages for a file shown in a demonstration.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS)]
pub struct SkillExampleFilePreview {
    pub name: String,
    pub pages: Vec<String>,
}

/// One exchange in a simplified skill demonstration.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS)]
pub struct SkillExampleTurn {
    pub prompt: SkillExampleText,
    pub reply: SkillExampleText,
    #[serde(rename = "promptImage")]
    pub prompt_image: Option<String>,
    #[serde(rename = "scoreImage")]
    pub score_image: Option<String>,
    #[serde(rename = "scoreTitle")]
    pub score_title: Option<String>,
    pub image: Option<String>,
    #[serde(default)]
    pub files: Vec<String>,
    #[serde(default, rename = "filePreviews")]
    pub file_previews: Vec<SkillExampleFilePreview>,
}

/// Embedded skill metadata and its demonstration.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
pub struct BuiltinSkillExample {
    pub id: String,
    pub title: SkillExampleText,
    pub description: SkillExampleText,
    pub turns: Vec<SkillExampleTurn>,
    pub attachment: Option<String>,
    #[serde(default)]
    pub attachment_preview: Vec<String>,
    pub initial_score: Option<String>,
}

/// A user-created skill managed by the desktop window.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
pub struct CustomSkill {
    pub name: String,
    pub title: Option<String>,
    pub description: String,
    pub default_description: Option<String>,
    pub content: String,
    pub enabled: bool,
}

/// Current state of managed built-in and custom skills.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
pub struct SkillsSnapshot {
    pub added: Vec<String>,
    pub builtin: Vec<CustomSkill>,
    pub custom: Vec<CustomSkill>,
    pub groups: Vec<BuiltinSkillGroup>,
}

/// A compact skill catalog entry for agent clients.
#[derive(Debug, Clone, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
pub struct AgentSkillSummary {
    pub id: String,
    pub builtin: bool,
    pub title: Option<String>,
    pub description: String,
    pub localized_title: Option<SkillExampleText>,
    pub localized_description: Option<SkillExampleText>,
    pub added: bool,
    pub enabled: bool,
}

/// Filter for the agent skill catalog.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(rename_all = "kebab-case")]
pub enum AgentSkillFilter {
    #[default]
    Enabled,
    Disabled,
    All,
}

/// Options for listing agent skills.
#[derive(Debug, Clone, Default, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(deny_unknown_fields)]
pub struct AgentSkillsListArgs {
    /// Enabled skills by default; disabled includes unadded built-in skills.
    #[serde(default)]
    pub filter: AgentSkillFilter,
}

/// A skill ID to read.
#[derive(Debug, Clone, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS)]
pub struct AgentSkillReadArgs {
    pub id: String,
}

/// The exact skill file and its content version.
#[derive(Debug, Clone, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
pub struct AgentSkillDetail {
    pub skill: AgentSkillSummary,
    pub content: String,
    pub content_hash: ContentHash,
}

/// Agent operations on Ossia-managed skills.
#[derive(Debug, Clone, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(
    tag = "action",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum AgentSkillChange {
    Add {
        id: String,
    },
    Create {
        title: String,
        description: String,
        body: String,
    },
    Update {
        id: String,
        expected_content_hash: ContentHash,
        title: Option<String>,
        description: Option<String>,
        body: Option<String>,
    },
    SetEnabled {
        id: String,
        enabled: bool,
    },
    Delete {
        id: String,
        expected_content_hash: ContentHash,
    },
}

/// One mutation to the local skill collection.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(tag = "action", rename_all = "kebab-case")]
pub enum SkillsChange {
    Add {
        name: String,
    },
    Remove {
        name: String,
    },
    Create {
        content: String,
    },
    Update {
        name: String,
        content: String,
    },
    CreateManaged {
        title: String,
        description: String,
        body: String,
    },
    UpdateManaged {
        name: String,
        title: Option<String>,
        description: String,
        body: String,
    },
    SetEnabled {
        name: String,
        enabled: bool,
    },
    Delete {
        name: String,
    },
}

/// One active or archived score shown in the management window.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
pub struct ManagementScoreSummary {
    pub document_id: DocumentId,
    pub title: String,
    pub created_at: String,
    pub updated_at: String,
    pub archived_at: Option<String>,
}

/// One bounded page of management score metadata.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
pub struct ManagementScorePage {
    pub items: Vec<ManagementScoreSummary>,
    pub total: usize,
    pub offset: usize,
    pub next_offset: Option<usize>,
}

/// Request a cached first-page preview, optionally retrying the latest failed generation.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS,
)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ManagementScorePreviewArgs {
    pub document_id: DocumentId,
    #[serde(default)]
    pub retry: bool,
}

/// Availability of one management score's first-page preview.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(
    tag = "state",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum ManagementScorePreview {
    Ready { data_url: String },
    Pending { job_id: JobId },
    Failed { error: AppError },
    Missing,
}
