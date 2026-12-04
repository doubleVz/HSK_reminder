import { useCallback, useEffect, useState } from 'react';

interface UseChineseTtsReturn {
  speak: (text: string) => void;
  stop: () => void;
  isSupported: boolean;
  isSpeaking: boolean;
}

export function useChineseTts(): UseChineseTtsReturn {
  const isSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [isSpeaking, setIsSpeaking] = useState(false);

  const stop = useCallback((): void => {
    if (!isSupported) return;
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
  }, [isSupported]);

  const speak = useCallback(
    (text: string): void => {
      if (!isSupported || !text.trim()) {
        return;
      }

      try {
        window.speechSynthesis.cancel();

        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'zh-CN';
        utterance.rate = 0.9;

        const voices = window.speechSynthesis.getVoices();
        const zhVoice =
          voices.find((v) => v.lang.toLowerCase().startsWith('zh-cn')) ??
          voices.find((v) => v.lang.toLowerCase().startsWith('zh'));
        if (zhVoice) {
          utterance.voice = zhVoice;
        }

        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => setIsSpeaking(false);
        utterance.onerror = () => setIsSpeaking(false);

        window.speechSynthesis.speak(utterance);
      } catch {
        setIsSpeaking(false);
      }
    },
    [isSupported],
  );

  useEffect(() => {
    return () => {
      if (isSupported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [isSupported]);

  return { speak, stop, isSupported, isSpeaking };
}
