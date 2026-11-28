export type Panel =
  | { kind: 'bot' }
  | { kind: 'create' }
  | { kind: 'join'; code?: string }
  | { kind: 'settings' }
  | { kind: 'credits' }
  | null;
