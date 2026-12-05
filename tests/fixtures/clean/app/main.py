from app.settings import Settings


def main():
    s = Settings(use_cache=True)
    return s.page_size
