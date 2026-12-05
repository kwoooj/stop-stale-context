from dataclasses import dataclass


@dataclass
class Settings:
    use_cache: bool = False
    debug_sql: bool = False
    page_size: int = 20
