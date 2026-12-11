/* Easy Pro Framework7 adapter entry.
 * Framework7 Core 8.3.4 (MIT, Copyright 2014-2024 Vladimir Kharlampidi).
 * Only the components used by the shared Easy Pro interaction layer are registered;
 * the router stays disabled so the existing stable navigation remains the single owner.
 * Build-time bundle: scripts/bundle-framework7.mjs; no runtime CDN.
 */
import Framework7 from 'framework7';
import Dialog from 'framework7/components/dialog';
import Toast from 'framework7/components/toast';
import Sheet from 'framework7/components/sheet';
import Actions from 'framework7/components/actions';
import Preloader from 'framework7/components/preloader';

Framework7.use([Dialog, Toast, Sheet, Actions, Preloader]);

window.Framework7 = Framework7;
