import type { AppInfo } from '../../model/app.types'

const functions: readonly [RegExp, readonly string[]][] = [
	[
		/^(?:7-zip(?: file manager)?|winrar|nanazip|peazip)$/,
		['архиватор', 'archiver', 'распаковать архив', 'extract archive'],
	],
	[
		/^(?:obs studio|sharex|bandicam|camtasia)$/,
		['запись экрана', 'screen recorder', 'record screen'],
	],
	[
		/^(?:telegram(?: desktop)?|discord|whatsapp|signal|viber)$/,
		['мессенджер', 'messenger'],
	],
	[
		/^(?:anydesk|rustdesk|teamviewer|remote desktop(?: connection)?|подключение к удаленному рабочему столу)$/,
		[
			'удаленный рабочий стол',
			'удалённый рабочий стол',
			'remote desktop',
			'удаленный доступ',
		],
	],
	[
		/^(?:hwinfo(?:32|64)?|hwmonitor|aida64(?: extreme| business| engineer)?|core temp)$/,
		[
			'температура',
			'temperature',
			'температура процессора',
			'cpu temperature',
		],
	],
	[
		/^crystaldiskmark(?: \d+)?$/,
		['скорость диска', 'disk speed', 'disk benchmark'],
	],
	[
		/^crystaldiskinfo(?: .*edition)?$/,
		['проверка диска', 'disk health', 'состояние диска'],
	],
	[
		/^(?:intel driver & support assistant|amd software adrenaline? edition|dell command \| update)$/,
		['обновление драйверов', 'driver update'],
	],
	[
		/^(?:naps2|epson scan(?: 2)?|hp (?:mfp )?scan|canon ij scan utility|brother controlcenter4|windows scan)$/,
		['сканер', 'scanner', 'сканирование', 'scan document'],
	],
]

const vendors = new Set(
	'hp epson canon brother kyocera pantum ricoh xerox lexmark'.split(' '),
)
const printer =
	/\b(?:printer|laserjet|officejet|deskjet|mfp|ecotank|pixma|workcentre|ecosys|print center)\b/
const excluded =
	/uninstall|installer|firmware|setup|удалени|установщик|деинстал/

export function purposeTerms(app: AppInfo): ReadonlySet<string> | undefined {
	if (
		(app.artifactKind && app.artifactKind !== 'application') ||
		app.visibilityClass === 'auxiliary'
	)
		return
	const name = app.name
		.toLowerCase()
		.trim()
		.replace(/\s+/g, ' ')
		.replace(/ \((?:32|64)[ -]?bit\)$/, '')
	if (excluded.test(name)) return
	const terms = functions.find(([pattern]) => pattern.test(name))?.[1]
	const vendor = /^\w+/.exec(name)?.[0]
	if (!vendor || !vendors.has(vendor)) return terms && new Set(terms)
	const result = new Set(terms)
	const isPrinter =
		printer.test(name) ||
		name === 'hp smart' ||
		/^brother (?:hl|dcp|mfc)[- ]/.test(name)
	if (isPrinter) {
		result
			.add('printer')
			.add('принтер')
			.add('принтер ' + vendor)
		if (/\bmfp\b/.test(name)) result.add('мфу').add('multifunction printer')
		for (const match of name.matchAll(
			/\b([a-z]{0,4})[- ]?(\d{3,5})([a-z]{0,4})\b/g,
		)) {
			const [, prefix, number, suffix] = match
			result
				.add(prefix + number)
				.add(prefix + number + suffix)
				.add(vendor + number)
				.add(vendor + ' ' + number)
		}
	}
	if (result.has('сканер'))
		result.add('сканер ' + vendor).add(vendor + ' scan')
	return result.size ? result : undefined
}

const dictionary = new Map<string, Set<string>>()
function key(words: string[]) {
	return [...words].sort().join(' ').replace(/ё/g, 'е')
}
for (const term of [
	...functions.flatMap(([, terms]) => terms),
	'printer',
	'принтер',
	'multifunction printer',
	...[...vendors].flatMap(v => ['принтер ' + v, 'сканер ' + v, v + ' scan']),
]) {
	const words = term.split(' ')
	for (const [index, word] of words.entries()) {
		for (let end = word.length; end >= Math.min(4, word.length); end--) {
			const k = key(
				words.map((w, i) => (i === index ? word.slice(0, end) : w)),
			)
			const entries = dictionary.get(k) ?? new Set<string>()
			entries.add(term)
			dictionary.set(k, entries)
		}
	}
}
export function purposeQueries(query: string) {
	if (/^[a-z]{1,10}[- ]\d{3,5}[a-z]{0,4}$/.test(query))
		return [query, query.replace(/[- ]/, '')]
	const terms =
		query.length <= 48 ? dictionary.get(key(query.split(' '))) : undefined
	return terms ? [...terms] : [query]
}
