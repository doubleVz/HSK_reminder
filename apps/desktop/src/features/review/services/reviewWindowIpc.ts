import { invokeCommand } from '@/shared/lib/tauri';

export async function completeReviewAndHideWindow(): Promise<void> {
  return invokeCommand<void>('window_complete_review_and_hide');
}

export async function snoozeReviewScheduler(minutes: number): Promise<void> {
  return invokeCommand<void>('scheduler_snooze', { minutes });
}

export async function setSchedulerReviewActive(active: boolean): Promise<void> {
  return invokeCommand<void>('scheduler_set_review_active', { active });
}

export async function openMainImportPage(): Promise<void> {
  return invokeCommand<void>('window_open_main', { route: '/import' });
}
