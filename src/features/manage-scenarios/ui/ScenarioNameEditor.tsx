import {
	InlineNameEditor,
	type NameEditorProps,
} from '../../../shared/ui/InlineNameEditor'

export function ScenarioNameEditor(props: NameEditorProps) {
	return (
		<InlineNameEditor
			{...props}
			appearance="inset"
			saveLabel="Save scenario name"
			cancelLabel="Cancel scenario renaming"
		/>
	)
}
