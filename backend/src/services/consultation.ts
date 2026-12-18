import type { KalreRepository } from '../db/repository.js';
import type { UserProfile } from '../types/domain.js';
import type { GeminiService } from './gemini.js';
import { DEFAULT_TIMEZONE, getLocalDateKey, shiftDateKey } from './nutrition.js';

export async function consultOnNutrition(repo: KalreRepository, gemini: GeminiService, user: UserProfile, question: string) {
  const todayKey = getLocalDateKey(new Date(), user.timezone || DEFAULT_TIMEZONE);
  const [recentLogs, history, current] = await Promise.all([
    repo.listFoodLogsByDateRange(user.telegramId, shiftDateKey(todayKey, -3), todayKey, true),
    repo.getRecentChatHistory(user.telegramId, 8),
    repo.getUser(user.telegramId)
  ]);
  const coaching = current?.personalCoaching;
  const revision = coaching?.memoryEnabled ? coaching.memoryRevision : null;
  const personalNotes = revision ? coaching?.memories : undefined;
  const relevantHistory = history.filter((message) => !message.personalMemoryRevision || message.personalMemoryRevision === revision);
  const answer = await gemini.answerNutritionQuestion({
    user, recentLogs, history: relevantHistory, todayKey, question, language: user.language, personalNotes
  });
  await repo.appendChatMessage(user.telegramId, { role: 'user', text: question, createdAt: new Date().toISOString() });
  await repo.appendChatMessage(user.telegramId, {
    role: 'assistant', text: answer, createdAt: new Date().toISOString(), ...(revision && { personalMemoryRevision: revision })
  });
  return answer;
}
