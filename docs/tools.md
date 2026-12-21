# Add a tool

The registry in apps/server/src/registry.ts exposes delegation, file delivery, review of a requested town file, archive searches and saving shared notes. Each plugin declares a schema, permission level and execution handler.

1. Declare a small argument schema in apps/server/src/policy.ts. Restrict lengths, enums and resource identifiers. Do not accept credentials, shell fragments or arbitrary target paths.
2. Write the server operation separately. Use workspace.ts as a reference. Bind the project, identity and permission in server code. Validate before any effect. Design a safe outcome for a crash or duplicate delivery.
3. Add the capability and minimum level in packages/shared/src/roles.ts. Register the plugin, add it to the policy schema and expose it via instruction and execute in registry.ts for an explicitly permitted role. Export the JSON schema to the provider. Parse returned arguments again with the original schema. Keep the operation inaccessible to every other role and to direct messages.
4. Check cancellation immediately before the effect, log a sanitized outcome and mark the task complete only after successful persistence. In tests cover denied roles, malicious arguments, cancellation and restart.

Do not substitute a regular subprocess for an execution sandbox. Payment, publishing and approved URL inspection use a separate local command path in operations.ts. Models cannot invoke those operations. Arbitrary web access and code execution remain disabled.
