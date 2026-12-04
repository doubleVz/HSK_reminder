use serde::Serialize;

#[derive(Debug, Clone)]
pub struct SchedulerScheduleConfig {
    pub schedule_times: Vec<String>,
    pub schedule_days: Vec<u32>,
    pub always_on_top: bool,
    pub new_words_per_day: i64,
}

impl Default for SchedulerScheduleConfig {
    fn default() -> Self {
        Self {
            schedule_times: vec![
                "09:30".to_string(),
                "14:30".to_string(),
                "20:00".to_string(),
            ],
            schedule_days: vec![1, 2, 3, 4, 5, 6, 7],
            always_on_top: true,
            new_words_per_day: 15,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SchedulerStatusDto {
    pub is_paused: bool,
    pub snooze_until: Option<String>,
    pub is_review_active: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TriggerReviewPayload {
    pub manual: bool,
}
