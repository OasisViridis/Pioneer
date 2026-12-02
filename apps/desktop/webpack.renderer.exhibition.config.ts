import webpack from 'webpack';
import type { Configuration } from 'webpack';

import productConfig from './webpack.renderer.config';

const config: Configuration = {
  ...productConfig,
  entry: './src/renderer/exhibition-index.tsx',
  plugins: [
    ...(productConfig.plugins ?? []).filter(
      (plugin) => !(plugin instanceof webpack.DefinePlugin),
    ),
    new webpack.DefinePlugin({
      PIONEER_EXHIBITION_BUILD: JSON.stringify(true),
    }),
  ],
};

export default config;
