# Security

Please report a vulnerability privately, with "Report a vulnerability" on the
Security tab of the GitHub repository, and not in a public issue. Only the
latest version gets fixes.

What the library does and does not do:

- Hiding something with `PermissionGate` or the navigation is not protection.
  The server must check every request.
- `Markdown` sanitises its input. Nothing else renders HTML from data.
- Secret fields never show a stored value; they send a new one only when it was
  typed.
- The build works with a Content-Security-Policy that has no `unsafe-inline`
  and no `unsafe-eval`.
