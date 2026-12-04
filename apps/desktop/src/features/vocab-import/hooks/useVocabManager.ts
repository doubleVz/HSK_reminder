import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isTauriRuntime } from '@/shared/lib/tauri';
import { syncWithCloudNow } from '@/shared/services/desktopSyncService';
import {
  bulkImportVocab,
  deleteDeck,
  deleteVocabItem,
  listDecks,
  listVocabItems,
  toggleDeckActive,
  upsertVocabItem,
} from '../services/vocabRepository';
import type {
  BulkImportPayload,
  CreateOrUpdateVocabPayload,
} from '../types/vocabImport.types';

export const VOCAB_QUERY_KEYS = {
  decks: ['vocab', 'decks'] as const,
  items: (deckId: string | null, search: string, offset: number) =>
    ['vocab', 'items', deckId, search, offset] as const,
};

export function useDecksQuery() {
  return useQuery({
    queryKey: VOCAB_QUERY_KEYS.decks,
    queryFn: async () => {
      if (!isTauriRuntime()) return [];
      return listDecks();
    },
  });
}

export function useVocabItemsQuery(params: {
  deckId: string | null;
  search: string;
  limit?: number;
  offset?: number;
}) {
  const offset = params.offset ?? 0;
  return useQuery({
    queryKey: VOCAB_QUERY_KEYS.items(params.deckId, params.search, offset),
    queryFn: async () => {
      if (!isTauriRuntime()) {
        return { items: [], total: 0 };
      }
      return listVocabItems({
        deckId: params.deckId,
        search: params.search,
        limit: params.limit ?? 50,
        offset,
      });
    },
  });
}

export function useVocabMutations() {
  const queryClient = useQueryClient();

  const invalidateAll = async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['vocab'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['review'] }),
    ]);
    void syncWithCloudNow();
  };

  const bulkImportMutation = useMutation({
    mutationFn: (payload: BulkImportPayload) => bulkImportVocab(payload),
    onSuccess: invalidateAll,
  });

  const toggleDeckMutation = useMutation({
    mutationFn: (args: { deckId: string; isActive: boolean }) =>
      toggleDeckActive(args.deckId, args.isActive),
    onSuccess: invalidateAll,
  });

  const deleteDeckMutation = useMutation({
    mutationFn: (deckId: string) => deleteDeck(deckId),
    onSuccess: invalidateAll,
  });

  const upsertVocabMutation = useMutation({
    mutationFn: (payload: CreateOrUpdateVocabPayload) =>
      upsertVocabItem(payload),
    onSuccess: invalidateAll,
  });

  const deleteVocabMutation = useMutation({
    mutationFn: (vocabId: string) => deleteVocabItem(vocabId),
    onSuccess: invalidateAll,
  });

  return {
    bulkImportMutation,
    toggleDeckMutation,
    deleteDeckMutation,
    upsertVocabMutation,
    deleteVocabMutation,
  };
}
