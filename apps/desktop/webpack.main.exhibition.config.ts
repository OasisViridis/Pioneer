import webpack from 'webpack';
import type { Configuration } from 'webpack';

import productConfig from './webpack.main.config';

const config: Configuration = {
  ...productConfig,
  entry: './src/main/exhibition-index.ts',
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
