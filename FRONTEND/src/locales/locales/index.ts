import { SupportedLanguageCode, TranslationSchema } from '../types';
import { en } from './en';
import { ta } from './ta';
import { hi } from './hi';
import { te } from './te';
import { kn } from './kn';
import { ml } from './ml';
import { bn } from './bn';
import { mr } from './mr';
import { gu } from './gu';
import { pa } from './pa';
import { or } from './or';
import { as } from './as';
import { ur } from './ur';
import { sa } from './sa';
import { kok } from './kok';
import { mai } from './mai';
import { ne } from './ne';
import { sd } from './sd';
import { doi } from './doi';
import { brx } from './brx';
import { mni } from './mni';
import { sat } from './sat';
import { ks } from './ks';

export const TRANSLATION_CATALOGS: Record<SupportedLanguageCode, TranslationSchema> = {
  en,
  ta,
  hi,
  te,
  kn,
  ml,
  bn,
  mr,
  gu,
  pa,
  or,
  as,
  ur,
  sa,
  kok,
  mai,
  ne,
  sd,
  doi,
  brx,
  mni,
  sat,
  ks,
};

export function getTranslationCatalog(code: SupportedLanguageCode): TranslationSchema {
  return TRANSLATION_CATALOGS[code] || TRANSLATION_CATALOGS.en;
}
