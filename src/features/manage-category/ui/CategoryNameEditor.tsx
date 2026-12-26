import {
	InlineNameEditor,
	type NameEditorProps,
} from '../../../shared/ui/InlineNameEditor'

export function CategoryNameEditor(props: NameEditorProps) {
	return (
		<InlineNameEditor
			{...props}
			appearance="light"
			saveLabel="Save category name"
			cancelLabel="Cancel category editing"
		/>
	)
}
