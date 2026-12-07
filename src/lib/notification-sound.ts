export type NotificationSoundType = "chime" | "bell" | "soft" | "alert";

export const notificationSoundOptions: { value: NotificationSoundType; label: string }[] = [
  { value: "chime", label: "رنين هادئ" },
  { value: "bell", label: "جرس واضح" },
  { value: "soft", label: "نغمة ناعمة" },
  { value: "alert", label: "تنبيه سريع" },
];

export function playNotificationSound(kind: NotificationSoundType = "chime") {
  if (typeof window === "undefined" || typeof window.AudioContext === "undefined") return;
  try {
    const context = new window.AudioContext();
    const patterns: Record<NotificationSoundType, { frequency: number; duration: number; gap: number; wave: OscillatorType }[]> = {
      chime: [
        { frequency: 880, duration: 0.13, gap: 0.04, wave: "sine" },
        { frequency: 1175, duration: 0.2, gap: 0, wave: "sine" },
      ],
      bell: [
        { frequency: 660, duration: 0.22, gap: 0.04, wave: "triangle" },
        { frequency: 880, duration: 0.24, gap: 0, wave: "triangle" },
      ],
      soft: [
        { frequency: 523, duration: 0.12, gap: 0.04, wave: "sine" },
        { frequency: 659, duration: 0.12, gap: 0.04, wave: "sine" },
        { frequency: 784, duration: 0.17, gap: 0, wave: "sine" },
      ],
      alert: [
        { frequency: 880, duration: 0.1, gap: 0.04, wave: "square" },
        { frequency: 660, duration: 0.1, gap: 0.04, wave: "square" },
        { frequency: 880, duration: 0.15, gap: 0, wave: "square" },
      ],
    };
    void context.resume().then(() => {
      let startAt = context.currentTime + 0.015;
      const notes = patterns[kind] ?? patterns.chime;
      notes.forEach((note, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = note.wave;
        oscillator.frequency.setValueAtTime(note.frequency, startAt);
        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.exponentialRampToValueAtTime(0.045, startAt + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + note.duration);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(startAt);
        oscillator.stop(startAt + note.duration + 0.01);
        if (index === notes.length - 1) oscillator.onended = () => void context.close();
        startAt += note.duration + note.gap;
      });
    }).catch(() => void context.close());
  } catch {
    // Audio is optional; never interrupt notification delivery.
  }
}
