import type {
  AIStatus,
  AutostartState,
  Overview,
  BodySummary,
  CareerOverview,
  ChatMessage,
  ChatSession,
  CredentialsOverview,
  DiaryOverview,
  FinanceOverview,
  FitnessOverview,
  HobbiesOverview,
  MediaOverview,
  Memory,
  RpgOverview,
  TripsOverview,
  VaultOverview,
} from '../types';

import { api } from './http';
export { api, DATA_CHANGED } from './http';
export { streamChat } from './chat';

export const endpoints = {
  overview: () => api.get<Overview>('/overview'),
  finance: () => api.get<FinanceOverview>('/finance'),
  body: () => api.get<BodySummary>('/body'),
  fitness: () => api.get<FitnessOverview>('/fitness'),
  hobbies: () => api.get<HobbiesOverview>('/hobbies'),
  diaries: () => api.get<DiaryOverview>('/diaries'),
  vault: () => api.get<VaultOverview>('/vault'),
  career: () => api.get<CareerOverview>('/career'),
  credentials: () => api.get<CredentialsOverview>('/credentials'),
  media: () => api.get<MediaOverview>('/media'),
  trips: () => api.get<TripsOverview>('/trips'),
  rpg: () => api.get<RpgOverview>('/rpg'),
  aiStatus: (refresh = false) => api.get<AIStatus>(`/ai/status${refresh ? '?refresh=1' : ''}`),
  uploadAvatar: (dataUrl: string) => api.post<{ ok: boolean }>('/profile/avatar', { dataUrl }),
  deleteAvatar: () => api.del<{ ok: boolean }>('/profile/avatar'),
  updateProfile: (patch: Partial<{ name: string; age: number | string; gender: string }>) =>
    api.patch<Overview['profile']>('/profile', patch),
  autostart: () => api.get<AutostartState>('/settings/autostart'),
  setAutostart: (enabled: boolean) => api.put<AutostartState>('/settings/autostart', { enabled }),
  chats: () => api.get<ChatSession[]>('/ai/chats'),
  createChat: (title?: string) => api.post<ChatSession>('/ai/chats', { title }),
  deleteChat: (id: string) => api.del<{ ok: boolean; chats: ChatSession[] }>(`/ai/chats/${id}`),
  chatMessages: (chatId: string) => api.get<ChatMessage[]>(`/ai/chats/${chatId}/messages`),
  clearChat: (chatId: string) => api.del(`/ai/chats/${chatId}/messages`),
  deleteMessage: (chatId: string, msgId: string) => api.del(`/ai/chats/${chatId}/messages/${msgId}`),
  memories: () => api.get<Memory[]>('/ai/memories'),
  deleteMemory: (id: string) => api.del(`/ai/memories/${id}`),
};

