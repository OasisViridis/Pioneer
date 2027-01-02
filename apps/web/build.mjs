import path from 'node:path';
import { fileURLToPath } from 'node:url';
import HtmlWebpackPlugin from 'html-webpack-plugin';
import webpack from 'webpack';

const dir = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(dir, 'dist');

const compiler = webpack({
  context: dir,
  mode: 'production',
  target: 'web',
  devtool: false,
  entry: './src/main.tsx',
  output: {
    path: distDir,
    filename: 'assets/pioneer-web.[contenthash:8].js',
    publicPath: '/',
    clean: true,
  },
  module: {
    rules: [
      {
        exclude: /node_modules/,
        test: /\.tsx?$/,
        use: {
          loader: 'ts-loader',
          options: {
            configFile: path.join(dir, 'tsconfig.json'),
            transpileOnly: true,
          },
        },
      },
      {
        test: /\.(png|svg|woff2)$/i,
        type: 'asset/resource',
        generator: {
          filename: 'assets/[name].[hash:8][ext]',
        },
      },
      {
        test: /\.css$/,
        use: ['style-loader', 'css-loader'],
      },
    ],
  },
  plugins: [
    new HtmlWebpackPlugin({
      template: path.join(dir, 'index.html'),
      filename: 'index.html',
    }),
  ],
  resolve: {
    extensions: ['.js', '.ts', '.tsx'],
  },
});

await new Promise((resolve, reject) => {
  compiler.run((error, stats) => {
    if (error) {
      reject(error);
      return;
    }
    if (stats?.hasErrors()) {
      reject(new Error(stats.toString({ all: false, errors: true })));
      return;
    }
    compiler.close((closeError) => {
      if (closeError) reject(closeError);
      else resolve();
    });
  });
});

console.log(`Built @pioneer/web into ${distDir}`);
