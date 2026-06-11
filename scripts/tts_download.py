#!/usr/bin/env python3
import argparse
import sys


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo-id", required=True)
    parser.add_argument("--target-dir", required=True)
    parser.add_argument("--cache-dir", required=True)
    args = parser.parse_args()

    try:
        from huggingface_hub import snapshot_download
    except Exception as exc:
        print(f"huggingface_hub is required in the project .venv: {exc}", file=sys.stderr)
        return 2

    try:
        snapshot_download(
            repo_id=args.repo_id,
            local_dir=args.target_dir,
            cache_dir=args.cache_dir,
            local_dir_use_symlinks=False,
        )
    except Exception as exc:
        print(f"failed to download {args.repo_id}: {exc}", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
