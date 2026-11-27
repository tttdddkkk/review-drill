import { defineConfig } from 'astro/config';
import vue from '@astrojs/vue';

// GitHub Pages ではリポジトリ名の下層（/review-drill/）で公開される
export default defineConfig({
  site: 'https://tttdddkkk.github.io',
  base: '/review-drill',
  integrations: [vue()],
});
