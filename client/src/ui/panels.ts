export type Panel =
  | { kind: 'bot' }
  | { kind: 'create' }
  | { kind: 'join'; code?: string }
  | { kind: 'watch'; code?: string }
  | { kind: 'settings' }
  | { kind: 'howto' }
  | { kind: 'credits' }
  | { kind: 'record' }
  | null;
