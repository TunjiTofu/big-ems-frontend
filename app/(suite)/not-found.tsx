import { EmptyState } from "@/components/shared/states";

export default function NotFound() {
  return (
    <>
      <h1 className="sr-only">Page not found</h1>
      <EmptyState action={{ label: "Go to home", href: "/" }}>This page does not exist. Check the address, or start again from home.</EmptyState>
    </>
  );
}
