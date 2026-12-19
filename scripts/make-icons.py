"""Windows: regenerate the app icons from assets/icons/icon-src.png."""
from pathlib import Path
import subprocess

if __name__ == "__main__":
    subprocess.run(["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass",
                    "-File", str(Path(__file__).with_suffix(".ps1"))], check=True)
