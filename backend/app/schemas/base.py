from pydantic import BaseModel, ConfigDict


class Out(BaseModel):
    """Base for response bodies. The API always sends every field, so fields with defaults
    are marked required in the OpenAPI contract and in the generated frontend types."""

    model_config = ConfigDict(json_schema_serialization_defaults_required=True)
