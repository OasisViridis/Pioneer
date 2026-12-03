import { FusesPlugin } from '@electron-forge/plugin-fuses';
import { WebpackPlugin } from '@electron-forge/plugin-webpack';
import path from 'node:path';

import mainConfig from './webpack.main.exhibition.config';
import rendererConfig from './webpack.renderer.exhibition.config';

import productConfig from './forge.config';

const { FuseV1Options, FuseVersion } = require('@electron/fuses') as {
  FuseV1Options: {
    EnableCookieEncryption: number;
    EnableEmbeddedAsarIntegrityValidation: number;
    EnableNodeCliInspectArguments: number;
    EnableNodeOptionsEnvironmentVariable: number;
    OnlyLoadAppFromAsar: number;
    RunAsNode: number;
  };
  FuseVersion: { V1: string };
};

const basePackagerConfig = productConfig.packagerConfig;
const exhibitionIconPath = path.resolve(__dirname, 'build-exhibition/icon.ico');

const config = {
  outDir: 'out-exhibition',
  packagerConfig: {
    ...basePackagerConfig,
    name: 'Pioneer Exhibition',
    executableName: 'PioneerExhibition',
    icon: exhibitionIconPath,
    extraResource: [exhibitionIconPath],
  },
  plugins: [
    new WebpackPlugin({
      mainConfig,
      port: 3002,
      renderer: {
        config: rendererConfig,
        entryPoints: [
          {
            html: './src/renderer/index.html',
            js: './src/renderer/exhibition-index.tsx',
            name: 'main_window',
            preload: {
              js: './src/preload/exhibition-index.ts',
            },
          },
        ],
      },
    }),
    new FusesPlugin({
      version: FuseVersion.V1 as never,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
};

export default config;
