import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { HStack } from "@astryxdesign/core/HStack";
import { VStack } from "@astryxdesign/core/VStack";

/** Shared page header for app pages. */
export function PageHeader({ title, sub, actions }: { title: string; sub?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <HStack justify="between" vAlign="end" gap={4} wrap="wrap">
      <VStack gap={1} maxWidth={672}>
        <Heading level={1}>{title}</Heading>
        {sub && <Text type="body" color="secondary" as="p">{sub}</Text>}
      </VStack>
      {actions && <HStack gap={2} vAlign="center" wrap="wrap">{actions}</HStack>}
    </HStack>
  );
}
