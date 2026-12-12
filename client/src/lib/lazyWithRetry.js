// TEAM P03 | STEP P03-053 | Review this file, then remove this marker only.
import { lazy } from 'react';
import { isModuleLoadError, recoverFromModuleLoadError } from '@/lib/moduleRecovery';

const RETRY_DELAYS_MS = [180, 550];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** React.lazy with two lightweight retries and one guarded deployment recovery. */
export function lazyWithRetry(importer) {
    return lazy(async () => {
        let lastError;
        for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
            try {
                return await importer();
            }
            catch (error) {
                lastError = error;
                if (!isModuleLoadError(error) || attempt === RETRY_DELAYS_MS.length)
                    break;
                await wait(RETRY_DELAYS_MS[attempt]);
            }
        }

        if (recoverFromModuleLoadError(lastError)) {
            // Navigation is in progress; keep Suspense active rather than showing
            // a misleading error page during the one-time recovery.
            return new Promise(() => {});
        }
        throw lastError;
    });
}
