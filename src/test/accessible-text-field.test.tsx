import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { TextField } from "../components/AccessibleTextField";
import { MenuItem } from "@mui/material";

function ControlledEditor() {
  const [value, setValue] = useState("First paragraph.\nSecond paragraph.");
  return <TextField
    id="editor"
    label="Document section"
    multiline
    minRows={3}
    value={value}
    onChange={(event) => setValue(event.target.value)}
  />;
}

describe("AccessibleTextField", () => {
  it("keeps the same textarea while editing controlled text", () => {
    render(<ControlledEditor />);
    const editor = screen.getByLabelText("Document section") as HTMLTextAreaElement;
    fireEvent.change(editor, { target: { value: "First edited paragraph.\nSecond paragraph." } });

    expect(screen.getByLabelText("Document section")).toBe(editor);
    expect(editor.value).toBe("First edited paragraph.\nSecond paragraph.");
  });

  it("associates a select label without an invalid for attribute", () => {
    const { container } = render(<TextField id="status" name="status" select label="Status" value="new">
      <MenuItem value="new">New</MenuItem>
    </TextField>);

    const label = screen.getByText("Status", { selector: "label" });
    expect(label).not.toHaveAttribute("for");
    expect(screen.getByRole("combobox").getAttribute("aria-labelledby")?.split(" ")).toContain(label.id);
    expect(container.querySelectorAll("textarea:not([id]):not([name])")).toHaveLength(0);
  });
});
