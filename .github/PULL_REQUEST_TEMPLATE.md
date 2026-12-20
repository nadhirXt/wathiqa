## Summary

<!-- Briefly describe what this PR changes and why. -->

## Type of change

- [ ] Bug fix (`fix`)
- [ ] New feature (`feat`)
- [ ] Documentation (`docs`)
- [ ] CI / tooling (`ci` / `chore`)
- [ ] Refactor (`refactor`)
- [ ] Tests (`test`)

## Verification checklist

- [ ] `npm run build` passes (TypeScript + Vite)
- [ ] `npm test` passes (unit tests + `corpus/` SHA-256)
- [ ] `cargo test --manifest-path src-tauri/Cargo.toml` passes (when touching Rust/Tauri)
- [ ] Files inside `corpus/` were **not** modified
- [ ] Tested on affected language/direction (EN / FR / AR RTL) if UI or transpiler changed
