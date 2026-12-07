import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    setDark(localStorage.getItem("theme") === "dark");
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
  const flip = () =>
    setDark((d) => {
      localStorage.setItem("theme", d ? "light" : "dark");
      return !d;
    });
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={flip}
      aria-label={dark ? "ライトモード" : "ダークモード"}
    >
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}
