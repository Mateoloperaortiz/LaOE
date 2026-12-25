import { requireOptionalNativeModule } from "expo";

const wallet = requireOptionalNativeModule<{
  canAddPasses(): boolean;
  presentPass(url: string): Promise<void>;
}>("OEWallet");

export function supportsAppleWallet() {
  return wallet?.canAddPasses() === true;
}
export async function presentPass(uri: string) {
  if (!wallet || !wallet.canAddPasses()) return false;
  await wallet.presentPass(uri);
  return true;
}
