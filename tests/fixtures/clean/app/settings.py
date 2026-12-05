from dataclasses import dataclass


@dataclass
class Settings:
    use_cache: bool = False
    page_size: int = 20
