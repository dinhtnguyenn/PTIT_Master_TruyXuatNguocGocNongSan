export const HARDCODED_ADMIN_WALLETS = [
  '0xd308d759F0986aADe715d8B2bf18d58c1680b9CC'.toLowerCase(),
];

export function isHardcodedAdmin(wallet?: string | null): boolean {
  if (!wallet) return false;
  return HARDCODED_ADMIN_WALLETS.includes(wallet.toLowerCase());
}
