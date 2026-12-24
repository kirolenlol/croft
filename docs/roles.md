# Create a villager

1. Open **Villagers** and select **New villager** or the copy icon on an existing role.
2. Enter a unique role title. Croft uses the title in the plaza, chat, tasks, activity and settings. Set a house, persona, goal, methods and limits.
3. Set a permission ceiling and check individual tools. Read allows archive searches and requested file reviews. Coordinate adds delegation. Write allows shared note creation and, for coders and custom roles, creating one workspace file. Writing a file does not execute it.
4. Choose a fox, rabbit or bear, a coat color, an accessory, an initial model assignment and a daily API cap. Save. Use the sliders next to the role to choose a different provider, model or budget.
5. Select the role to chat and visit its district. Use Everyone for assignment and delivery. The Mayor considers configured roles for delegation. Demo mode supports the sample workflow and introductions.

Roles are instructions and permissions. The Banker and Social Media Manager process only explicit local commands under the [operations policy](operations.md). The DevOps role requires Write access for an explicitly requested website preview or GitHub draft. Models cannot authorize deployment. A role description cannot bypass server checks.

For new built-in templates, edit packages/shared/src/roles.ts and add coverage in apps/server/tests/roles.test.ts. Keep role identifiers stable so existing messages and historical activity remain linked.
