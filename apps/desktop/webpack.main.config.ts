import webpack from 'webpack';
import type { Configuration } from 'webpack';

const config: Configuration = {
  entry: './src/main/index.ts',
  mode: process.env.NODE_ENV === 'production' ? 'production' : 'development',
  module: {
    rules: [
      {
        exclude: /node_modules/,
        test: /\.tsx?$/,
        use: 'ts-loader',
      },
    ],
  },
  plugins: [
    new webpack.DefinePlugin({
      PIONEER_EXHIBITION_BUILD: JSON.stringify(false),
    }),
  ],
  resolve: {
    extensions: ['.js', '.ts', '.tsx'],
  },
};

export default config;
