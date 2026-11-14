// The nordinvest theme. `astryx experimental theme editor` wrote this file once and never changes it again.
// The checked settings live in nordinvest.settings.json and the generated nordinvest.settings.ts;
// change them with `astryx experimental theme editor set nordinvest ...`. Add your own changes below: they win over the settings.
import {defineTheme} from '@astryxdesign/core/theme';
import {nordinvestSettings} from './nordinvest.settings';

export const nordinvestTheme = defineTheme({
  extends: nordinvestSettings,
  name: 'nordinvest',
});
