import DefaultTheme from 'vitepress/theme';
import SearchLayout from './SearchLayout.vue';
import './search.css';

export default {
  extends: DefaultTheme,
  Layout: SearchLayout
};
