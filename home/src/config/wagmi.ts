import { getDefaultConfig } from '@rainbow-me/rainbowkit';
import { sepolia } from 'wagmi/chains';

export const config = getDefaultConfig({
  appName: 'Shadow AMM',
  projectId: '4b07bbd5c2b54f9a86ce9df6087c6b59',
  chains: [sepolia],
  ssr: false,
});
