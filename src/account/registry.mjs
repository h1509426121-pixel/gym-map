// Browser-side access to the existing record-core registry without duplicating it.
import '../record-core.js';
const core=globalThis.GymRecordCore;
if(!core?.storageRegistry)throw new Error('record-core registry unavailable');
export const storageRegistry=core.storageRegistry;
