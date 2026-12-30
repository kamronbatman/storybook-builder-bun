import type { Meta, StoryObj } from "storybook-builder-bun/react";
import { expect, userEvent, within } from "storybook/test";
import { Button } from "./button";
const meta = { component: Button, args: { children: "Click" } } satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Primary: Story = {};
export const Outline: Story = { args: { variant: "outline" } };
export const Clicks: Story = { play: async ({ canvasElement }) => { const b = within(canvasElement).getByRole("button"); await userEvent.click(b); await expect(b).toHaveAttribute("data-n", "1"); } };
