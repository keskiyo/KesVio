import type { AppInfo } from '../model/app.types'

type IdentityFields = Pick<
	AppInfo,
	| 'id'
	| 'preferenceIdentity'
	| 'canonicalIdentity'
	| 'volumeId'
	| 'isolatedPreferenceIdentity'
>

export function nativeAppIdentity(app: IdentityFields): string {
	return app.preferenceIdentity ?? app.canonicalIdentity ?? app.id
}

export function appIdentity(app: IdentityFields): string {
	return app.isolatedPreferenceIdentity ?? nativeAppIdentity(app)
}

export function appTargetIdentity(app: IdentityFields): string {
	return `${app.volumeId ?? ''}|${nativeAppIdentity(app)}`
}
