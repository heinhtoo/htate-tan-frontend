import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { SearchIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "./ui/button";

function SearchInput({
  placeHolder,
  path,
  className,
  delay = 250,
}: {
  placeHolder: string;
  path: string;
  className?: string;
  delay?: number;
}) {
  const [searchParams] = useSearchParams();
  const q = searchParams.get("q") ?? "";
  const [value, setValue] = useState(q);
  const navigate = useNavigate();

  useEffect(() => {
    setValue(q);
  }, [q]);

  useEffect(() => {
    if (value === q) return;

    const timer = setTimeout(() => {
      const separator = path.includes("?") ? "&" : "?";
      const next = value
        ? `${path}${separator}q=${encodeURIComponent(value)}`
        : path;
      navigate(next);
    }, delay);

    return () => clearTimeout(timer);
  }, [value, q, path, delay, navigate]);

  const commitSearch = () => {
    const separator = path.includes("?") ? "&" : "?";
    const next = value
      ? `${path}${separator}q=${encodeURIComponent(value)}`
      : path;
    navigate(next);
  };

  return (
    <div className={cn("w-full max-w-[250px] relative p-1", className)}>
      <Input
        className="w-full bg-white max-w-[250px] h-10 rounded-full pl-5 text-gray-800 pr-10"
        placeholder={placeHolder}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            commitSearch();
          }
        }}
      />
      <Button
        className="rounded-full absolute right-3 top-3 size-6"
        size={"icon"}
        variant={"ghost"}
        onClick={commitSearch}
      >
        <SearchIcon />
      </Button>
    </div>
  );
}

export default SearchInput;
