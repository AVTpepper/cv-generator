import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AppThemeProvider } from "../theme/ThemeContext";
import { AppStoreProvider } from "../store/AppStore";
import { Dashboard } from "../pages/Dashboard";
import { AuthProvider } from "../auth/AuthContext";

describe("Dashboard", () => {
  it("shows the application overview", () => {
    render(<MemoryRouter><AuthProvider><AppThemeProvider><AppStoreProvider><Dashboard /></AppStoreProvider></AppThemeProvider></AuthProvider></MemoryRouter>);
    expect(screen.getByText("Hello, there")).toBeInTheDocument();
    expect(screen.getByText("Your application list is empty")).toBeInTheDocument();
  });
});
