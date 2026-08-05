import { TextField as MuiTextField, type TextFieldProps } from "@mui/material";

/**
 * Keeps consistent form metadata without replacing Material UI's input.
 * In particular, multiline inputs must retain the same textarea node while
 * controlled values change so selection and composition are preserved.
 */
export function TextField(props: TextFieldProps) {
  const { select, multiline, minRows, maxRows, rows, slotProps, SelectProps, ...rest } = props;
  const labelId = select && props.id ? `${props.id}-label` : undefined;
  return <MuiTextField
    {...rest}
    select={select}
    multiline={multiline}
    autoComplete={props.autoComplete ?? "off"}
    {...(multiline ? { rows: Number(rows ?? minRows ?? 3) } : { minRows, maxRows, rows })}
    SelectProps={select ? { ...SelectProps, labelId } : SelectProps}
    slotProps={{
      ...slotProps,
      inputLabel: {
        ...(select ? { id: labelId, htmlFor: undefined } : {}),
        ...slotProps?.inputLabel
      },
      input: {
        ...(multiline ? { inputComponent: "textarea" } : {}),
        ...slotProps?.input
      }
    }}
  />;
}
