export type ArmoryTab = 'classes' | 'maps';

export type Panel =
  | { kind: 'bot' }
  | { kind: 'create' }
  | { kind: 'join'; code?: string }
  | { kind: 'watch'; code?: string }
  | { kind: 'settings' }
  | { kind: 'howto' }
  | { kind: 'credits' }
  | { kind: 'record' }
  | { kind: 'armory'; tab?: ArmoryTab; item?: string }
  | null;
