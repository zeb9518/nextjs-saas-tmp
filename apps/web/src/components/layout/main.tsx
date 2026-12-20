import { cn } from "@/lib/utils";

type MainProps = React.HTMLAttributes<HTMLElement> & {
  fixed?: boolean;
  fluid?: boolean;
  ref?: React.Ref<HTMLElement>;
};

export function Main({ fixed, className, fluid, ...props }: MainProps) {
  return (
    <main
      data-layout={fixed ? "fixed" : "auto"}
      className={cn(
        "min-h-0 px-4 py-3 lg:py-6 [@media(max-height:760px)]:py-3",

        // If layout is fixed, make the main container flex and grow
        fixed && "flex grow flex-col overflow-hidden",

        // If layout is not fluid, set the max-width
        !fluid && "@7xl/content:mx-auto @7xl/content:w-full @7xl/content:max-w-7xl",
        className,
      )}
      {...props}
    />
  );
}

export function PageHeading({ title, desc }: { title: string; desc: string }) {
  return (
    <div className="min-w-0 self-center md:self-auto">
      <h1 className="text-lg font-semibold tracking-tight md:text-xl lg:text-3xl lg:font-bold [@media(max-height:760px)]:text-xl">
        {title}
      </h1>
      <p className="sr-only text-muted-foreground lg:not-sr-only [@media(max-height:760px)]:sr-only">
        {desc}
      </p>
    </div>
  );
}
